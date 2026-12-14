"use client";

import * as React from "react";
import {
  CheckIcon,
  CopyIcon,
  RefreshCwIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import { recordAiFeedbackAction } from "@/app/(shell)/assistant/actions";
import { Button } from "@coridawn/ui/components/ui/button";

export {
  Bubble,
  BubbleContent,
  Message,
  MessageContent,
  type MessageProps,
} from "@coridawn/ui/components/ai";

export function MessageFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-footer"
      className={cn("flex items-center gap-1", className)}
      {...props}
    />
  );
}

export interface MessageActionsProps {
  textToCopy: string;
  question?: string;
  messageId?: string | null;
  onRegenerate?: () => void;
  className?: string;
}

export function MessageActions({
  textToCopy,
  question = "",
  messageId = null,
  onRegenerate,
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
      className={`flex items-center pt-1 text-muted-foreground select-none transition-opacity ${className}`}
      role="toolbar"
      aria-label="Message feedback and actions"
    >
      {/* 1. Copy button */}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="icon"
              variant="tertiary"
              onClick={handleCopy}
              aria-label={copied ? "Copied" : "Copy"}
              className="size-control-sm"
            >
              {copied ? (
                <CheckIcon className="size-4 text-success animate-in zoom-in-50" />
              ) : (
                <CopyIcon />
              )}
            </Button>
          }
        />
        <TooltipPopup side="top">{copied ? "Copied!" : "Copy"}</TooltipPopup>
      </Tooltip>

      {/* 2. Helpful (Thumbs Up) */}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="icon"
              variant="tertiary"
              onClick={() => handleFeedback("up")}
              aria-label="Helpful"
              aria-pressed={sentiment === "up"}
              className="size-control-sm"
            >
              <ThumbsUpIcon />
            </Button>
          }
        />
        <TooltipPopup side="top">Helpful</TooltipPopup>
      </Tooltip>

      {/* 3. Not Helpful (Thumbs Down) */}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="icon"
              variant="tertiary"
              onClick={() => handleFeedback("down")}
              aria-label="Not helpful"
              aria-pressed={sentiment === "down"}
              className="size-control-sm"
            >
              <ThumbsDownIcon />
            </Button>
          }
        />
        <TooltipPopup side="top">Not helpful</TooltipPopup>
      </Tooltip>

      {onRegenerate && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="icon"
                variant="tertiary"
                onClick={onRegenerate}
                aria-label="Regenerate"
                className="size-control-sm"
              >
                <RefreshCwIcon />
              </Button>
            }
          />
          <TooltipPopup side="top">Regenerate</TooltipPopup>
        </Tooltip>
      )}
    </div>
  );
}

export interface MessageAvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  role: "user" | "assistant";
  src?: string;
  name?: string;
}

export function MessageAvatar({
  role,
  src,
  name,
  className = "",
  ...props
}: MessageAvatarProps) {
  return (
    <div
      className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold select-none ${
        role === "user"
          ? "bg-primary text-primary-foreground"
          : "bg-muted text-foreground border border-border"
      } ${className}`}
      {...props}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name || role}
          className="size-full rounded-full object-cover"
        />
      ) : (
        <span>
          {name ? name[0]?.toUpperCase() : role === "user" ? "U" : "M"}
        </span>
      )}
    </div>
  );
}
