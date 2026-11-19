"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { DynamicToolUIPart, ToolUIPart, UIMessage } from "ai";
import {
  Attachment,
  AttachmentInfo,
  AttachmentPreview,
  Attachments,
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
  MessageResponse,
  Source,
  Sources,
  SourcesContent,
  SourcesTrigger,
  Task,
  TaskContent,
  TaskItem,
  TaskTrigger,
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@indisoftpro/ui/components/ai-elements";
import { NavigationActionCard } from "@indisoftpro/ui/components/ai";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  CheckIcon,
  CopyIcon,
  RefreshCwIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "@indisoftpro/ui/components/ui/icons";

export interface IndiMessageMetadata {
  ttftMs?: number;
  totalMs?: number;
  modelId?: string;
  provider?: string;
  usedFallback?: boolean;
  totalTokens?: number;
  suggestions?: string[];
}

interface DataTaskPart {
  type: "data-indi-task";
  data: { label: string; items?: string[] };
}

interface DataActionPart {
  type: "data-indi-action";
  data: {
    title: string;
    description?: string;
    actionLabel: string;
    href: string;
  };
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
  return `Approve preparing a draft action?`;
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

export function IndiMessageItem({
  message,
  questionForFeedback,
  isStreaming,
  onRegenerate,
  onToolApproval,
}: {
  message: UIMessage<IndiMessageMetadata>;
  questionForFeedback?: string;
  isStreaming?: boolean;
  onRegenerate?: () => void;
  onToolApproval: (approvalId: string, approved: boolean) => void;
}) {
  const router = useRouter();
  const [copied, setCopied] = React.useState(false);
  const [feedback, setFeedback] = React.useState<"up" | "down" | null>(null);

  const parts = message.parts ?? [];

  const fileParts = parts.filter((p) => p.type === "file");
  const sourceParts = parts.filter((p) => p.type === "source-url");
  const taskParts = parts.filter(
    (p): p is DataTaskPart => (p as { type: string }).type === "data-indi-task",
  );
  const actionParts = parts.filter(
    (p): p is DataActionPart =>
      (p as { type: string }).type === "data-indi-action",
  );
  const textContent = parts
    .filter((p): p is { type: "text"; text: string } => p.type === "text")
    .map((p) => p.text)
    .join("");

  const handleCopy = async () => {
    if (!textContent) return;
    await navigator.clipboard.writeText(textContent).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const sendFeedback = async (sentiment: "up" | "down") => {
    setFeedback(sentiment);
    await fetch("/api/assistant/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messageId: message.id,
        question: questionForFeedback ?? "Assistant turn",
        sentiment,
      }),
    }).catch(() => {});
  };

  return (
    <Message
      from={message.role}
      data-testid={
        message.role === "user" ? "indi-user-message" : "indi-assistant-message"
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

        {message.role === "assistant" && taskParts.length > 0 && (
          <div className="flex flex-col gap-1">
            {taskParts.map((tp, idx) => (
              <Task key={`${message.id}-task-${idx}`} defaultOpen={false}>
                <TaskTrigger title={tp.data.label} />
                {tp.data.items && tp.data.items.length > 0 && (
                  <TaskContent>
                    {tp.data.items.map((item, i) => (
                      <TaskItem key={i}>{item}</TaskItem>
                    ))}
                  </TaskContent>
                )}
              </Task>
            ))}
          </div>
        )}

        {message.role === "assistant" &&
          parts.map((part, idx) => {
            if (part.type === "text") {
              if (!part.text.trim()) return null;
              return (
                <MessageResponse
                  key={`${message.id}-text-${idx}`}
                  isAnimating={Boolean(isStreaming)}
                >
                  {part.text}
                </MessageResponse>
              );
            }

            if (part.type === "dynamic-tool" || part.type.startsWith("tool-")) {
              const toolPart = part as ToolUIPart | DynamicToolUIPart;
              const toolName = getToolName(toolPart);
              const writeDraft = isWriteDraftTool(toolName);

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
                      data-testid={`indi-confirmation-${toolName}`}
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
                            data-testid="indi-confirm-reject"
                          >
                            Discard
                          </ConfirmationAction>
                          <ConfirmationAction
                            variant="primary"
                            onClick={() =>
                              onToolApproval(toolPart.approval!.id, true)
                            }
                            data-testid="indi-confirm-approve"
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
                        variant="outline"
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

              // Read tool output: render compact Tool collapsible + extract navigation action block if returned
              const outObj =
                toolPart.output && typeof toolPart.output === "object"
                  ? (toolPart.output as {
                      blocks?: Array<{
                        kind?: string;
                        title?: string;
                        description?: string;
                        actionLabel?: string;
                        href?: string;
                      }>;
                    })
                  : null;
              const navBlock = outObj?.blocks?.find(
                (b) => b.kind === "action" && b.href,
              );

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

                  {navBlock && navBlock.href && (
                    <NavigationActionCard
                      title={navBlock.title || "Open screen"}
                      description={navBlock.description}
                      actionLabel={navBlock.actionLabel || "Open"}
                      href={navBlock.href}
                      onNavigate={(href) => router.push(href)}
                    />
                  )}
                </div>
              );
            }

            return null;
          })}

        {message.role === "user" && textContent && (
          <div className="whitespace-pre-wrap text-sm">{textContent}</div>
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

        {message.role === "assistant" &&
          !isStreaming &&
          textContent.trim().length > 0 && (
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
                onClick={() => void sendFeedback("up")}
                className={feedback === "up" ? "text-success" : undefined}
              >
                <ThumbsUpIcon className="size-3.5" aria-hidden="true" />
              </MessageAction>

              <MessageAction
                tooltip="Not helpful"
                label="Mark not helpful"
                onClick={() => void sendFeedback("down")}
                className={feedback === "down" ? "text-destructive" : undefined}
              >
                <ThumbsDownIcon className="size-3.5" aria-hidden="true" />
              </MessageAction>
            </MessageActions>
          )}
      </MessageContent>
    </Message>
  );
}
