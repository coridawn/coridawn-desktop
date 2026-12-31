"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  sanitizeToolSlugLeakage,
  type VoiceCallSummaryPayload,
} from "@coridawn/ai";
import type { DynamicToolUIPart, ToolUIPart, UIMessage } from "ai";
import { StreamingMarkdown } from "./streaming-markdown";
import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  Attachments,
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtHeader,
  ChainOfThoughtStep,
  Confirmation,
  ConfirmationAccepted,
  ConfirmationAction,
  ConfirmationActions,
  ConfirmationRejected,
  ConfirmationRequest,
  ConfirmationTitle,
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
  ScoutInteractiveChartCard,
  ScoutQuestionCard,
  Source,
  Sources,
  SourcesContent,
  SourcesTrigger,
  SubAgent,
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
  WorkingGradientCard,
  WorkingPulse,
  type ClarifyingQuestionOption,
  type InteractiveChartData,
} from "@coridawn/ui/components/ai-elements";
import {
  GenerativeReportCard,
  NavigationActionCard,
} from "@coridawn/ui/components/ai";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { Button } from "@coridawn/ui/components/ui/button";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  AudioWaveIcon,
  CheckIcon,
  CopyIcon,
  RefreshCwIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "@coridawn/ui/components/ui/icons";

export interface ScoutMessageMetadata {
  createdAt?: number;
  ttftMs?: number;
  totalMs?: number;
  modelId?: string;
  provider?: string;
  usedFallback?: boolean;
  totalTokens?: number;
  suggestions?: string[];
}

export interface ReportReaderArtifact {
  title: string;
  summary: string;
  periodLabel?: string;
  totals?: Array<{
    key: string;
    label: string;
    value: string;
    kind?: "money" | "count" | "quantity" | "date" | "text";
  }>;
  columns?: string[];
  rows?: Array<Record<string, string>>;
  chart?: {
    type: "bar" | "area";
    title: string;
    points: Array<{ label: string; value: string }>;
  };
  link?: string;
}

interface DataActionPart {
  type: "data-scout-action";
  data: {
    title: string;
    description?: string;
    actionLabel: string;
    href: string;
  };
}

interface DataAckPart {
  type: "data-scout-ack";
  data: { text: string };
}

interface DataProgressPart {
  type: "data-scout-progress";
  data: { label: string };
}

interface DataVoiceCallPart {
  type: "data-scout-voice-call";
  data: VoiceCallSummaryPayload;
}

function formatCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatMessageTimestamp(createdAt?: number): string {
  if (!createdAt) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(createdAt));
}

interface RawInsightBlock {
  kind?: string;
  title?: string;
  caption?: string;
  summary?: string;
  description?: string;
  actionLabel?: string;
  href?: string;
  link?: string;
  reportHref?: string;
  periodLabel?: string;
  chartType?: "bar" | "line" | "area" | "donut";
  unit?: "money" | "quantity" | "count" | "percent";
  currency?: "INR" | "USD" | "EUR" | "NONE";
  primarySeriesLabel?: string;
  secondarySeriesLabel?: string;
  points?: Array<{
    label: string;
    value: number | string;
    secondaryValue?: number | string;
  }>;
  totals?: Array<{
    key: string;
    label: string;
    value: string;
    kind?: "money" | "count" | "quantity" | "date" | "text";
  }>;
  columns?: string[];
  rows?: Array<
    | Record<string, string>
    | { cells?: Array<{ value?: string }>; href?: string }
  >;
  chart?: {
    type?: "bar" | "area";
    title?: string;
    points?: Array<{ label: string; value: string }>;
  };
}

const WORKING_CARD_TOOLS = new Set([
  "render_chart",
  "generate_financial_report",
  "get_business_snapshot",
  "get_sales",
  "get_expenses",
  "get_receivables",
  "get_payables",
  "get_gst_summary",
  "delegate_subagent",
]);

function getWorkingCardDetail(toolName: string): string {
  switch (toolName) {
    case "render_chart":
      return "Building interactive chart…";
    case "generate_financial_report":
      return "Generating financial report…";
    case "get_business_snapshot":
      return "Summarizing KPIs across your books…";
    case "get_sales":
      return "Analyzing sales register…";
    case "get_gst_summary":
      return "Computing GST liability & ITC…";
    case "delegate_subagent":
      return "Consulting domain sub-agent…";
    default:
      return "Querying live Coridawn books…";
  }
}

function formatWriteConfirmationSummary(
  toolName: string,
  input: Record<string, unknown> | undefined,
): string {
  const data = input ?? {};
  if (toolName === "create_item_draft") {
    return `Create draft ${String(data.itemType ?? "stock")} item "${String(
      data.name ?? "New item",
    )}" (GST ${String(data.gstRate ?? "18")}%${
      data.sellingPrice ? `, Sale ₹${String(data.sellingPrice)}` : ""
    })? It stays inactive until you activate it.`;
  }
  if (toolName === "create_invoice_draft") {
    return `Prepare a draft ${
      data.kind === "purchase" ? "purchase bill" : "sales invoice"
    } for ${String(data.party ?? "party")} (${String(data.quantity ?? "1")} × ₹${String(
      data.rate ?? "0",
    )})? Nothing will be posted to your books.`;
  }
  if (toolName === "record_receipt_draft") {
    return `Prepare a draft receipt of ₹${String(data.amount ?? "0")} from ${String(
      data.party ?? "customer",
    )} into ${String(data.mode ?? "bank")}? Nothing will be posted yet.`;
  }
  return "Approve preparing a draft action?";
}

function getToolName(part: ToolUIPart | DynamicToolUIPart): string {
  return part.type === "dynamic-tool"
    ? part.toolName
    : part.type.replace(/^tool-/, "");
}

function isWriteDraftTool(toolName: string): boolean {
  return (
    toolName === "create_item_draft" ||
    toolName === "create_invoice_draft" ||
    toolName === "record_receipt_draft"
  );
}

function tryParseChartObject(rawJson: string): InteractiveChartData | null {
  try {
    const obj = JSON.parse(rawJson.trim()) as Record<string, unknown>;
    if (!obj || typeof obj !== "object") return null;
    if (
      obj.kind !== "chart" &&
      obj.kind !== "interactive_chart" &&
      !(typeof obj.chartType === "string" && Array.isArray(obj.points))
    ) {
      return null;
    }
    const rawPoints = Array.isArray(obj.points) ? obj.points : [];
    const points = rawPoints
      .filter(
        (p): p is Record<string, unknown> =>
          Boolean(p) &&
          typeof p === "object" &&
          typeof (p as Record<string, unknown>).label === "string",
      )
      .map((p) => ({
        label: String(p.label),
        value:
          typeof p.value === "number" || typeof p.value === "string"
            ? p.value
            : 0,
        ...(p.secondaryValue !== undefined
          ? {
              secondaryValue:
                typeof p.secondaryValue === "number" ||
                typeof p.secondaryValue === "string"
                  ? p.secondaryValue
                  : 0,
            }
          : {}),
      }));
    if (points.length === 0) return null;

    const rawTitle = String(obj.title || obj.caption || "Chart");
    const inferredCurrency: InteractiveChartData["currency"] =
      obj.currency === "USD" ||
      obj.currency === "EUR" ||
      obj.currency === "INR" ||
      obj.currency === "NONE"
        ? obj.currency
        : /\bUSD\b|\$/i.test(rawTitle)
          ? "USD"
          : /\bEUR\b|€/i.test(rawTitle)
            ? "EUR"
            : "INR";

    return {
      title: rawTitle,
      subtitle: typeof obj.subtitle === "string" ? obj.subtitle : undefined,
      chartType:
        obj.chartType === "line" || obj.chartType === "area"
          ? obj.chartType
          : "bar",
      unit:
        obj.unit === "quantity" ||
        obj.unit === "count" ||
        obj.unit === "percent"
          ? obj.unit
          : "money",
      currency: inferredCurrency,
      primarySeriesLabel:
        typeof obj.primarySeriesLabel === "string"
          ? obj.primarySeriesLabel
          : undefined,
      secondarySeriesLabel:
        typeof obj.secondarySeriesLabel === "string"
          ? obj.secondarySeriesLabel
          : undefined,
      points,
    };
  } catch {
    return null;
  }
}

type TextSegment =
  | { type: "markdown"; text: string }
  | { type: "chart"; chart: InteractiveChartData }
  | { type: "working-chart" };

/**
 * Defensively intercepts any fenced chart JSON blocks emitted in markdown text
 * and converts them into Interactive Chart cards (or a Working card while streaming).
 */
function splitTextAndEmbeddedCharts(
  markdown: string,
  isStreaming: boolean,
): TextSegment[] {
  const segments: TextSegment[] = [];
  const fenceRe = /```(?:json|chart)?\s*\r?\n([\s\S]*?)```/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRe.exec(markdown)) !== null) {
    const parsedChart = tryParseChartObject(match[1] ?? "");
    if (!parsedChart) continue;
    if (match.index > lastIndex) {
      const prefix = markdown.slice(lastIndex, match.index).trim();
      if (prefix) segments.push({ type: "markdown", text: prefix });
    }
    segments.push({ type: "chart", chart: parsedChart });
    lastIndex = match.index + match[0].length;
  }

  const tail = markdown.slice(lastIndex);
  if (isStreaming) {
    const partialOpen = /```(?:json|chart)?\s*\r?\n([\s\S]*)$/i.exec(tail);
    if (
      partialOpen &&
      /"(?:kind"\s*:\s*"(?:chart|interactive_chart)|chartType|points)/i.test(
        partialOpen[1] ?? "",
      )
    ) {
      const beforePartial = tail.slice(0, partialOpen.index).trim();
      if (beforePartial) {
        segments.push({ type: "markdown", text: beforePartial });
      }
      segments.push({ type: "working-chart" });
      return segments;
    }
  }

  if (tail.trim()) {
    segments.push({ type: "markdown", text: tail });
  }
  return segments;
}

function renderInsightBlocks(
  blocks: RawInsightBlock[] | undefined,
  keyPrefix: string,
  onNavigate: (href: string) => void,
  onOpenReportReader?: (artifact: ReportReaderArtifact) => void,
): React.ReactNode[] {
  if (!Array.isArray(blocks) || blocks.length === 0) return [];
  const rendered: React.ReactNode[] = [];

  blocks.forEach((b, bIdx) => {
    const k = `${keyPrefix}-blk-${bIdx}`;
    if (b.kind === "chart" && Array.isArray(b.points) && b.points.length > 0) {
      rendered.push(
        <ScoutInteractiveChartCard
          key={k}
          data={{
            title: b.title || b.caption || "Analytics Chart",
            chartType:
              b.chartType === "line" || b.chartType === "area"
                ? b.chartType
                : "bar",
            unit: b.unit ?? "money",
            currency: b.currency ?? "INR",
            primarySeriesLabel: b.primarySeriesLabel,
            secondarySeriesLabel: b.secondarySeriesLabel,
            points: b.points,
          }}
        />,
      );
      return;
    }

    if (b.kind === "report") {
      const normalizedRows = Array.isArray(b.rows)
        ? b.rows.filter(
            (r): r is Record<string, string> =>
              Boolean(r) && !Array.isArray((r as { cells?: unknown }).cells),
          )
        : undefined;
      const chart =
        b.chart && Array.isArray(b.chart.points)
          ? {
              type: (b.chart.type === "area" ? "area" : "bar") as
                "bar" | "area",
              title: b.chart.title || "Breakdown",
              points: b.chart.points,
            }
          : undefined;
      const artifact: ReportReaderArtifact = {
        title: b.title || "Financial Report",
        summary: b.summary || "",
        periodLabel: b.periodLabel,
        totals: b.totals,
        columns: b.columns,
        rows: normalizedRows,
        chart,
        link: b.link || "/reports",
      };
      rendered.push(
        <GenerativeReportCard
          key={k}
          title={artifact.title}
          summary={artifact.summary}
          periodLabel={artifact.periodLabel}
          totals={artifact.totals}
          columns={artifact.columns}
          rows={artifact.rows}
          chart={artifact.chart}
          link={artifact.link}
          onOpenReport={onNavigate}
          onOpenReader={
            onOpenReportReader ? () => onOpenReportReader(artifact) : undefined
          }
        />,
      );
      return;
    }

    if (
      b.kind === "table" &&
      Array.isArray(b.columns) &&
      Array.isArray(b.rows) &&
      b.rows.length > 0
    ) {
      const cols = b.columns;
      const mappedRows: Array<Record<string, string>> = b.rows.map((row) => {
        if ("cells" in row && Array.isArray(row.cells)) {
          const cells = row.cells;
          const rec: Record<string, string> = {};
          cols.forEach((col, ci) => {
            const cell = cells[ci];
            rec[col] =
              typeof cell === "object" && cell !== null
                ? String((cell as { value?: unknown }).value ?? "—")
                : String(cell ?? "—");
          });
          return rec;
        }
        return row as Record<string, string>;
      });
      const artifact: ReportReaderArtifact = {
        title: b.caption || "Records",
        summary: `${mappedRows.length} ${mappedRows.length === 1 ? "row" : "rows"}`,
        columns: cols,
        rows: mappedRows,
        link: b.reportHref || "/reports",
      };
      rendered.push(
        <GenerativeReportCard
          key={k}
          title={artifact.title}
          summary={artifact.summary}
          columns={artifact.columns}
          rows={artifact.rows}
          link={artifact.link}
          onOpenReport={onNavigate}
          onOpenReader={
            onOpenReportReader ? () => onOpenReportReader(artifact) : undefined
          }
        />,
      );
      return;
    }

    if (b.kind === "action" && b.href) {
      rendered.push(
        <NavigationActionCard
          key={k}
          title={b.title || "Open screen"}
          description={b.description}
          actionLabel={b.actionLabel || "Open"}
          href={b.href}
          onNavigate={onNavigate}
        />,
      );
    }
  });

  return rendered;
}

export function ScoutMessageItem({
  message,
  conversationId,
  questionForFeedback,
  isStreaming,
  hideInlineClarification = false,
  onRegenerate,
  onRetryWithCorrection,
  onToolApproval,
  onSelectQuestionOption,
  onOpenReportReader,
}: {
  message: UIMessage<ScoutMessageMetadata>;
  conversationId?: string | null;
  questionForFeedback?: string;
  isStreaming?: boolean;
  hideInlineClarification?: boolean;
  onRegenerate?: () => void;
  onRetryWithCorrection?: (correctionText: string) => void;
  onToolApproval: (approvalId: string, approved: boolean) => void;
  onSelectQuestionOption?: (promptText: string) => void;
  onOpenReportReader?: (artifact: ReportReaderArtifact) => void;
}) {
  const router = useRouter();
  const [copied, setCopied] = React.useState(false);
  const [feedback, setFeedback] = React.useState<"up" | "down" | null>(null);
  const [selectedReason, setSelectedReason] = React.useState<string | null>(
    null,
  );
  const [feedbackNote, setFeedbackNote] = React.useState("");
  const [feedbackSaved, setFeedbackSaved] = React.useState(false);

  const parts = message.parts ?? [];

  const fileParts = parts.filter((p) => p.type === "file");
  const sourceParts = parts.filter((p) => p.type === "source-url");
  const actionParts = parts.filter(
    (p): p is DataActionPart =>
      (p as { type: string }).type === "data-scout-action",
  );
  const ackParts = parts.filter(
    (p): p is DataAckPart => (p as { type: string }).type === "data-scout-ack",
  );
  const progressParts = parts.filter(
    (p): p is DataProgressPart =>
      (p as { type: string }).type === "data-scout-progress",
  );
  const voiceCallParts = parts.filter(
    (p): p is DataVoiceCallPart =>
      (p as { type: string }).type === "data-scout-voice-call",
  );
  const reasoningDurationSec =
    typeof message.metadata?.totalMs === "number" &&
    message.metadata.totalMs > 0
      ? Math.max(1, Math.round(message.metadata.totalMs / 1000))
      : undefined;
  const latestProgressLabel =
    progressParts.length > 0
      ? progressParts[progressParts.length - 1]?.data?.label
      : null;
  const textContent = parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("");
  const hasVisibleAssistantContent = parts.some((part) => {
    if (part.type === "text" || part.type === "reasoning") {
      const text = (part as { text?: unknown }).text;
      return typeof text === "string" && text.trim().length > 0;
    }
    if (
      part.type === "file" ||
      part.type === "source-url" ||
      (part as { type?: string }).type === "data-scout-action" ||
      (part as { type?: string }).type === "data-scout-ack"
    ) {
      return true;
    }
    const type = (part as { type?: string }).type ?? "";
    if (type === "dynamic-tool" || type.startsWith("tool-")) return true;
    if (type.startsWith("data-scout-")) {
      return ![
        "data-scout-title",
        "data-scout-progress",
        "data-scout-staged-update",
      ].includes(type);
    }
    return false;
  });

  if (
    message.role === "assistant" &&
    !isStreaming &&
    !hasVisibleAssistantContent
  ) {
    return null;
  }

  const voiceSummaryText = voiceCallParts
    .map((vc) => vc.data.summary)
    .filter(Boolean)
    .join("\n");

  const handleCopy = async () => {
    const payload = textContent || voiceSummaryText;
    if (!payload) return;
    await navigator.clipboard.writeText(payload).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const sendFeedback = async (
    sentiment: "up" | "down",
    reasonCode?: string,
    note?: string,
  ) => {
    setFeedback(sentiment);
    if (reasonCode) setSelectedReason(reasonCode);
    await fetch("/api/assistant/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversationId: conversationId ?? null,
        messageId: message.id,
        question: questionForFeedback ?? "Assistant turn",
        sentiment,
        reasonCode,
        note,
        traceSnapshot: {
          modelId: message.metadata?.modelId,
          provider: message.metadata?.provider,
        },
      }),
    }).catch(() => {});
    setFeedbackSaved(true);
  };

  return (
    <Message
      from={message.role}
      data-testid={
        message.role === "user"
          ? "scout-user-message"
          : "scout-assistant-message"
      }
    >
      <MessageContent>
        {fileParts.length > 0 && (
          <Attachments variant="inline" className="mb-1">
            {fileParts.map((fp, idx) => (
              <Attachment
                key={`${message.id}-file-${idx}`}
                data={{ ...fp, id: `${message.id}-file-${idx}` }}
              >
                <AttachmentPreview />
                <AttachmentInfo />
              </Attachment>
            ))}
          </Attachments>
        )}

        {message.role === "assistant" && ackParts.length > 0 && (
          <div
            data-testid="scout-part1-ack"
            className="flex flex-col gap-1.5 rounded-card bg-surface-secondary px-3 py-2 text-sm text-foreground"
          >
            {ackParts.map((ack, aIdx) => (
              <p key={`${message.id}-ack-${aIdx}`} className="leading-relaxed">
                {ack.data.text}
              </p>
            ))}
            {isStreaming && !textContent.trim() && latestProgressLabel && (
              <WorkingPulse label={latestProgressLabel} mode="processing" />
            )}
          </div>
        )}

        {message.role === "assistant" &&
          parts.map((part, idx) => {
            if (part.type === "reasoning") {
              const reasoningText =
                typeof (part as { text?: unknown }).text === "string"
                  ? (part as { text: string }).text
                  : "";
              const isReasoningStreaming = Boolean(
                isStreaming && idx === parts.length - 1,
              );
              if (!reasoningText.trim() && !isReasoningStreaming) return null;
              return (
                <Reasoning
                  key={`${message.id}-reasoning-${idx}`}
                  isStreaming={isReasoningStreaming}
                >
                  <ReasoningTrigger
                    isStreaming={isReasoningStreaming}
                    durationSec={reasoningDurationSec}
                  />
                  {reasoningText.trim() && (
                    <ReasoningContent>{reasoningText}</ReasoningContent>
                  )}
                </Reasoning>
              );
            }

            if (part.type === "text") {
              if (!part.text.trim()) return null;
              const isLastText = Boolean(
                isStreaming && idx === parts.length - 1,
              );
              const segments = splitTextAndEmbeddedCharts(
                part.text,
                isLastText,
              );
              return (
                <div
                  key={`${message.id}-text-${idx}`}
                  className="flex flex-col gap-2"
                >
                  {segments.map((seg, sIdx) => {
                    if (seg.type === "working-chart") {
                      return (
                        <WorkingGradientCard
                          key={`${message.id}-wchart-${sIdx}`}
                          label="Working on it..."
                          detail="Building interactive chart…"
                        />
                      );
                    }
                    if (seg.type === "chart") {
                      return (
                        <ScoutInteractiveChartCard
                          key={`${message.id}-ichart-${sIdx}`}
                          data={seg.chart}
                        />
                      );
                    }
                    return (
                      <StreamingMarkdown
                        key={`${message.id}-md-${sIdx}`}
                        text={seg.text}
                        isStreaming={isLastText}
                      />
                    );
                  })}
                  {isLastText && (
                    <WorkingPulse
                      label="Responding…"
                      mode="responding"
                      size="sm"
                    />
                  )}
                </div>
              );
            }

            if (part.type === "dynamic-tool" || part.type.startsWith("tool-")) {
              const toolPart = part as ToolUIPart | DynamicToolUIPart;
              const toolName = getToolName(toolPart);
              const writeDraft = isWriteDraftTool(toolName);
              const isToolRunning =
                toolPart.state === "input-streaming" ||
                toolPart.state === "input-available";

              if (writeDraft && toolPart.approval) {
                const outputObj =
                  toolPart.output && typeof toolPart.output === "object"
                    ? (toolPart.output as Record<string, unknown>)
                    : null;
                const draftHref =
                  typeof outputObj?.href === "string"
                    ? outputObj.href
                    : typeof outputObj?.voucherHref === "string"
                      ? outputObj.voucherHref
                      : null;

                return (
                  <div
                    key={`${message.id}-tool-${idx}`}
                    className="flex flex-col gap-2"
                  >
                    <Confirmation
                      approval={toolPart.approval}
                      state={toolPart.state}
                      data-testid={`scout-confirmation-${toolName}`}
                    >
                      <ConfirmationTitle>
                        {formatWriteConfirmationSummary(
                          toolName,
                          toolPart.input as Record<string, unknown> | undefined,
                        )}
                      </ConfirmationTitle>
                      <ConfirmationRequest>
                        <ConfirmationActions>
                          <ConfirmationAction
                            variant="secondary"
                            onClick={() =>
                              onToolApproval(toolPart.approval!.id, false)
                            }
                            data-testid="scout-confirm-reject"
                          >
                            Discard
                          </ConfirmationAction>
                          <ConfirmationAction
                            variant="primary"
                            onClick={() =>
                              onToolApproval(toolPart.approval!.id, true)
                            }
                            data-testid="scout-confirm-approve"
                          >
                            Approve draft
                          </ConfirmationAction>
                        </ConfirmationActions>
                      </ConfirmationRequest>
                      <ConfirmationAccepted>
                        <p className="text-xs font-medium text-success">
                          Draft approved and saved (not posted).
                        </p>
                      </ConfirmationAccepted>
                      <ConfirmationRejected>
                        <p className="text-xs text-muted-foreground">
                          Draft discarded. No changes saved.
                        </p>
                      </ConfirmationRejected>
                    </Confirmation>

                    {draftHref && toolPart.state === "output-available" && (
                      <Button
                        variant="secondary"
                        size="sm"
                        render={<Link href={draftHref} />}
                        className="w-fit"
                      >
                        Review saved draft
                      </Button>
                    )}
                  </div>
                );
              }

              const outObj =
                toolPart.output && typeof toolPart.output === "object"
                  ? (toolPart.output as Record<string, unknown>)
                  : null;

              if (
                toolName === "render_chart" &&
                toolPart.state === "output-available" &&
                outObj &&
                Array.isArray(outObj.points)
              ) {
                const chartData = outObj as unknown as InteractiveChartData;
                return (
                  <div
                    key={`${message.id}-tool-${idx}`}
                    className="flex flex-col gap-2"
                  >
                    <Tool defaultOpen={false}>
                      <ToolHeader
                        type="dynamic-tool"
                        toolName="render_chart"
                        state={toolPart.state}
                      />
                      <ToolContent>
                        <ToolInput input={toolPart.input} />
                      </ToolContent>
                    </Tool>
                    <ScoutInteractiveChartCard data={chartData} />
                  </div>
                );
              }

              if (
                toolName === "manage_todo_plan" ||
                toolName.startsWith("stage_draft_") ||
                toolName === "stage_ledger_allocation" ||
                toolName === "update_staged_change"
              ) {
                return null;
              }

              if (
                toolName === "ask_clarifying_question" &&
                toolPart.state === "output-available" &&
                outObj &&
                typeof outObj.question === "string" &&
                Array.isArray(outObj.options)
              ) {
                if (hideInlineClarification) return null;
                return (
                  <ScoutQuestionCard
                    key={`${message.id}-tool-${idx}`}
                    question={sanitizeToolSlugLeakage(outObj.question)}
                    contextHint={
                      typeof outObj.contextHint === "string"
                        ? sanitizeToolSlugLeakage(outObj.contextHint)
                        : undefined
                    }
                    options={outObj.options as ClarifyingQuestionOption[]}
                    onSelect={onSelectQuestionOption}
                  />
                );
              }

              if (
                toolName === "create_plan" &&
                toolPart.state === "output-available" &&
                outObj &&
                Array.isArray(outObj.steps)
              ) {
                const steps = outObj.steps as Array<{
                  label: string;
                  detail?: string;
                  status?: "done" | "in_progress" | "pending";
                }>;
                const doneCount = steps.filter(
                  (s) => s.status !== "pending",
                ).length;
                return (
                  <ChainOfThought key={`${message.id}-tool-${idx}`} defaultOpen>
                    <ChainOfThoughtHeader
                      title={
                        typeof outObj.title === "string" &&
                        outObj.title.trim().length > 0 &&
                        outObj.title !== "Execution plan"
                          ? outObj.title
                          : "Planning"
                      }
                      completedCount={doneCount}
                      totalCount={steps.length}
                    />
                    <ChainOfThoughtContent>
                      {steps.map((st, stIdx) => (
                        <ChainOfThoughtStep
                          key={stIdx}
                          label={st.label}
                          detail={st.detail}
                          status={st.status ?? "done"}
                        />
                      ))}
                    </ChainOfThoughtContent>
                  </ChainOfThought>
                );
              }

              if (
                toolName === "delegate_subagent" &&
                toolPart.state === "output-available" &&
                outObj
              ) {
                const subBlocks = Array.isArray(outObj.blocks)
                  ? (outObj.blocks as RawInsightBlock[])
                  : [];
                return (
                  <div
                    key={`${message.id}-tool-${idx}`}
                    className="flex flex-col gap-2"
                  >
                    <SubAgent
                      agentName={
                        typeof outObj.agentName === "string"
                          ? outObj.agentName
                          : "Specialist Sub-Agent"
                      }
                      roleLabel={
                        typeof outObj.roleLabel === "string"
                          ? outObj.roleLabel
                          : undefined
                      }
                      task={typeof outObj.task === "string" ? outObj.task : ""}
                      findings={
                        Array.isArray(outObj.findings)
                          ? (outObj.findings as string[])
                          : []
                      }
                    />
                    {renderInsightBlocks(
                      subBlocks,
                      `${message.id}-sub-${idx}`,
                      (href) => router.push(href),
                      onOpenReportReader,
                    )}
                  </div>
                );
              }

              const blocks = Array.isArray(outObj?.blocks)
                ? (outObj.blocks as RawInsightBlock[])
                : [];

              return (
                <div
                  key={`${message.id}-tool-${idx}`}
                  className="flex flex-col gap-2"
                >
                  <Tool defaultOpen={false}>
                    {toolPart.type === "dynamic-tool" ? (
                      <ToolHeader
                        type="dynamic-tool"
                        toolName={toolPart.toolName}
                        state={toolPart.state}
                      />
                    ) : (
                      <ToolHeader type={toolPart.type} state={toolPart.state} />
                    )}
                    <ToolContent>
                      <ToolInput input={toolPart.input} />
                      <ToolOutput
                        output={toolPart.output}
                        errorText={toolPart.errorText}
                      />
                    </ToolContent>
                  </Tool>

                  {isToolRunning && WORKING_CARD_TOOLS.has(toolName) && (
                    <WorkingGradientCard
                      label="Working on it..."
                      detail={getWorkingCardDetail(toolName)}
                    />
                  )}

                  {toolPart.state === "output-available" &&
                    renderInsightBlocks(
                      blocks,
                      `${message.id}-tool-${idx}`,
                      (href) => router.push(href),
                      onOpenReportReader,
                    )}
                </div>
              );
            }

            return null;
          })}

        {message.role === "user" && textContent && (
          <div className="whitespace-pre-wrap text-sm">
            {sanitizeToolSlugLeakage(textContent)}
          </div>
        )}

        {message.role === "assistant" && actionParts.length > 0 && (
          <div className="flex flex-col gap-2 pt-1">
            {actionParts.map((ap, idx) => (
              <NavigationActionCard
                key={`${message.id}-nav-${idx}`}
                title={ap.data.title}
                description={ap.data.description}
                actionLabel={ap.data.actionLabel}
                href={ap.data.href}
                onNavigate={(href) => router.push(href)}
              />
            ))}
          </div>
        )}

        {message.role === "assistant" && sourceParts.length > 0 && (
          <Sources className="pt-1">
            <SourcesTrigger count={sourceParts.length} />
            <SourcesContent>
              {sourceParts.map((sp, idx) => (
                <Source
                  key={`${message.id}-src-${idx}`}
                  href={sp.url}
                  title={sp.title || "Help guide"}
                />
              ))}
            </SourcesContent>
          </Sources>
        )}

        {message.role === "assistant" && voiceCallParts.length > 0 && (
          <div className="flex flex-col gap-2">
            {voiceCallParts.map((vc, idx) => (
              <div
                key={`${message.id}-vc-${idx}`}
                data-testid="scout-voice-call-summary"
                className="flex flex-col gap-2.5 rounded-frame bg-surface-secondary p-4"
              >
                <div className="flex items-center gap-2 text-sm">
                  <AudioWaveIcon
                    className="size-4 shrink-0 text-foreground"
                    aria-hidden="true"
                  />
                  <span className="font-semibold text-foreground">
                    Voice call
                  </span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatCallDuration(vc.data.durationSec)}
                  </span>
                </div>
                <p className="text-sm leading-relaxed text-foreground">
                  {vc.data.summary}
                </p>
                {Array.isArray(vc.data.topics) && vc.data.topics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {vc.data.topics.map((topic) => (
                      <Badge key={topic} variant="outline">
                        {topic}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {message.role === "assistant" &&
          !isStreaming &&
          (textContent.trim().length > 0 || voiceCallParts.length > 0) && (
            <div className="flex flex-col gap-2">
              <MessageActions>
                <MessageAction
                  tooltip={copied ? "Copied" : "Copy answer"}
                  label="Copy answer"
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <CheckIcon
                      className="size-3.5 text-success"
                      aria-hidden="true"
                    />
                  ) : (
                    <CopyIcon className="size-3.5" aria-hidden="true" />
                  )}
                </MessageAction>

                {onRegenerate && (
                  <MessageAction
                    tooltip="Regenerate"
                    label="Regenerate answer"
                    onClick={onRegenerate}
                  >
                    <RefreshCwIcon className="size-3.5" aria-hidden="true" />
                  </MessageAction>
                )}

                <MessageAction
                  tooltip="Helpful"
                  label="Mark helpful"
                  onClick={() => void sendFeedback("up", "helpful")}
                  className={feedback === "up" ? "text-success" : undefined}
                >
                  <ThumbsUpIcon className="size-3.5" aria-hidden="true" />
                </MessageAction>

                <MessageAction
                  tooltip="Not helpful"
                  label="Mark not helpful"
                  data-testid="copilot-thumbs-down-btn"
                  onClick={() => void sendFeedback("down")}
                  className={
                    feedback === "down" ? "text-destructive" : undefined
                  }
                >
                  <ThumbsDownIcon className="size-3.5" aria-hidden="true" />
                </MessageAction>

                {feedback === "up" && feedbackSaved && (
                  <span className="text-xs text-muted-foreground">
                    Thanks — saved
                  </span>
                )}
              </MessageActions>

              {feedback === "down" && (
                <div
                  data-testid="copilot-feedback-drawer"
                  className="flex flex-col gap-2 rounded-control bg-surface-subdued p-3"
                >
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        {
                          code: "inaccurate_numbers",
                          label: "Inaccurate numbers",
                        },
                        { code: "wrong_action", label: "Wrong action" },
                        { code: "misunderstood", label: "Misunderstood" },
                        { code: "too_wordy", label: "Too wordy" },
                        { code: "other", label: "Other" },
                      ] as const
                    ).map((chip) => (
                      <Button
                        key={chip.code}
                        type="button"
                        size="sm"
                        variant={
                          selectedReason === chip.code ? "primary" : "secondary"
                        }
                        onClick={() =>
                          void sendFeedback("down", chip.code, feedbackNote)
                        }
                      >
                        {chip.label}
                      </Button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Input
                      value={feedbackNote}
                      onChange={(e) => setFeedbackNote(e.target.value)}
                      placeholder="Optional 1-line correction or preference…"
                      size="sm"
                      className="flex-1"
                      aria-label="Feedback correction note"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        void sendFeedback(
                          "down",
                          selectedReason ?? "other",
                          feedbackNote,
                        )
                      }
                    >
                      Save note
                    </Button>
                    {onRetryWithCorrection && (
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        data-testid="copilot-retry-correction-btn"
                        onClick={() => {
                          const correction =
                            feedbackNote.trim() ||
                            (selectedReason
                              ? `Correction feedback (${selectedReason.replace(/_/g, " ")})`
                              : "Please revise and be concise and accurate.");
                          void sendFeedback(
                            "down",
                            selectedReason ?? "other",
                            correction,
                          );
                          onRetryWithCorrection(correction);
                        }}
                      >
                        Retry with correction
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
      </MessageContent>
      {message.metadata?.createdAt ? (
        <span className="mt-1 self-end text-xs text-muted-foreground">
          {formatMessageTimestamp(message.metadata.createdAt)}
        </span>
      ) : null}
    </Message>
  );
}
