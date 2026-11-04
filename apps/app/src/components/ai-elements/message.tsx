"use client";

import * as React from "react";
import {
  CheckIcon,
  CopyIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "@indisoftpro/ui/components/ui/icons";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import { StreamingText } from "@/components/assistant/streaming-text";
import { recordAiFeedbackAction } from "@/app/(shell)/assistant/actions";
import type { Fact } from "@indisoftpro/ai";

export interface MessageProps extends React.HTMLAttributes<HTMLDivElement> {
  role: "user" | "assistant";
  children: React.ReactNode;
}

export function Message({
  role,
  children,
  className = "",
  ...props
}: MessageProps) {
  return (
    <div
      data-role={role}
      className={`group relative flex flex-col gap-2 ${
        role === "user" ? "items-end" : "items-start w-full"
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export interface MessageContentProps {
  role: "user" | "assistant";
  text?: string;
  isStreaming?: boolean;
  facts?: Fact[];
  children?: React.ReactNode;
  className?: string;
}

export function MessageContent({
  role,
  text = "",
  isStreaming = false,
  facts = [],
  children,
  className = "",
}: MessageContentProps) {
  if (role === "user") {
    return (
      <div
        className={`bg-[#f1f1f1] dark:bg-[#262626] text-foreground rounded-2xl px-4 py-2.5 max-w-[85%] text-sm leading-relaxed whitespace-pre-wrap break-words shadow-2xs ${className}`}
      >
        {text || children}
      </div>
    );
  }

  // Assistant: renders directly on the panel background, NO bubble, NO card, NO avatar beside prose
  return (
    <div className={`w-full text-sm text-foreground leading-relaxed ${className}`}>
      {text ? (
        <StreamingText
          text={text}
          isStreaming={isStreaming}
          facts={facts}
        />
      ) : null}
      {children}
    </div>
  );
}

export interface MessageActionsProps {
  textToCopy: string;
  question?: string;
  messageId?: string | null;
  className?: string;
}

/**
 * Sidekick reaction row: strictly THREE outline buttons:
 * 1. Copy
 * 2. Helpful (Thumbs Up)
 * 3. Not Helpful (Thumbs Down)
 */
export function MessageActions({
  textToCopy,
  question = "",
  messageId = null,
  className = "",
}: MessageActionsProps) {
  const [copied, setCopied] = React.useState(false);
  const [sentiment, setSentiment] = React.useState<"up" | "down" | null>(null);

  const handleCopy = React.useCallback(async () => {
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard permission failure
    }
  }, [textToCopy]);

  const handleFeedback = React.useCallback(
    async (next: "up" | "down") => {
      const updated = sentiment === next ? null : next;
      setSentiment(updated);
      if (updated) {
        await recordAiFeedbackAction({
          messageId,
          question: question.slice(0, 500),
          sentiment: updated,
        }).catch(() => {});
      }
    },
    [sentiment, messageId, question],
  );

  return (
    <div
      className={`flex items-center gap-1 pt-1 text-muted-foreground select-none transition-opacity ${className}`}
      role="toolbar"
      aria-label="Message feedback and actions"
    >
      {/* 1. Copy button */}
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={handleCopy}
              aria-label={copied ? "Copied" : "Copy"}
              className="flex size-7 items-center justify-center rounded-md hover:bg-surface-secondary hover:text-foreground transition-colors active:scale-95"
            >
              {copied ? (
                <CheckIcon className="size-3.5 text-success animate-in zoom-in-50" />
              ) : (
                <CopyIcon className="size-3.5" />
              )}
            </button>
          }
        />
        <TooltipPopup side="top">{copied ? "Copied!" : "Copy"}</TooltipPopup>
      </Tooltip>

      {/* 2. Helpful (Thumbs Up) */}
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={() => handleFeedback("up")}
              aria-label="Helpful"
              aria-pressed={sentiment === "up"}
              className={`flex size-7 items-center justify-center rounded-md transition-colors active:scale-95 ${
                sentiment === "up"
                  ? "bg-primary/10 text-primary font-semibold"
                  : "hover:bg-surface-secondary hover:text-foreground"
              }`}
            >
              <ThumbsUpIcon className="size-3.5" />
            </button>
          }
        />
        <TooltipPopup side="top">Helpful</TooltipPopup>
      </Tooltip>

      {/* 3. Not Helpful (Thumbs Down) */}
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              onClick={() => handleFeedback("down")}
              aria-label="Not helpful"
              aria-pressed={sentiment === "down"}
              className={`flex size-7 items-center justify-center rounded-md transition-colors active:scale-95 ${
                sentiment === "down"
                  ? "bg-destructive/10 text-destructive font-semibold"
                  : "hover:bg-surface-secondary hover:text-foreground"
              }`}
            >
              <ThumbsDownIcon className="size-3.5" />
            </button>
          }
        />
        <TooltipPopup side="top">Not helpful</TooltipPopup>
      </Tooltip>
    </div>
  );
}
