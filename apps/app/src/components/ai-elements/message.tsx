"use client";

import * as React from "react";
import {
  CheckIcon,
  CopyIcon,
  ThumbsDownIcon,
  ThumbsUpIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import { recordAiFeedbackAction } from "@/app/(shell)/assistant/actions";
import { Button } from "@indisoftpro/ui/components/ui/button";

export interface MessageProps extends React.HTMLAttributes<HTMLDivElement> {
  align?: "start" | "end";
}

export function Message({
  align = "start",
  children,
  className = "",
  ...props
}: MessageProps) {
  return (
    <div
      data-slot="message"
      data-role={align === "end" ? "user" : "assistant"}
      data-align={align}
      className={cn(
        "group/message flex w-full min-w-0 text-sm",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function Bubble({
  align = "start",
  variant = "default",
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  align?: "start" | "end";
  variant?: "default" | "muted";
}) {
  return (
    <div
      data-slot="bubble"
      data-align={align}
      data-variant={variant}
      className={cn(
        "group/bubble relative flex w-fit max-w-[80%] min-w-0 flex-col gap-1 rounded-xl",
        align === "end" && "ms-auto",
        variant === "default"
          ? "[&>[data-slot=bubble-content]]:bg-primary [&>[data-slot=bubble-content]]:text-primary-foreground"
          : "[&>[data-slot=bubble-content]]:bg-surface-secondary [&>[data-slot=bubble-content]]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function BubbleContent({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="bubble-content"
      className={cn(
        "w-fit max-w-full min-w-0 overflow-hidden rounded-xl border border-transparent px-3 py-2 text-sm leading-relaxed break-words",
        className,
      )}
      {...props}
    />
  );
}

export function MessageContent({
  children,
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="message-content"
      className={cn(
        "flex w-full min-w-0 flex-col gap-2.5 text-sm leading-relaxed text-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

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
      className={`flex items-center pt-1 text-muted-foreground select-none transition-opacity ${className}`}
      role="toolbar"
      aria-label="Message feedback and actions"
    >
      {/* 1. Copy button */}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              onClick={handleCopy}
              aria-label={copied ? "Copied" : "Copy"}
            >
              {copied ? (
                <CheckIcon
                  strokeWidth={2}
                  className="size-4 text-success animate-in zoom-in-50"
                />
              ) : (
                <CopyIcon strokeWidth={2} className="size-4" />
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
              size="icon-sm"
              variant="ghost"
              onClick={() => handleFeedback("up")}
              aria-label="Helpful"
              aria-pressed={sentiment === "up"}
            >
              <ThumbsUpIcon strokeWidth={2} className="size-4" />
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
              size="icon-sm"
              variant="ghost"
              onClick={() => handleFeedback("down")}
              aria-label="Not helpful"
              aria-pressed={sentiment === "down"}
            >
              <ThumbsDownIcon strokeWidth={2} className="size-4" />
            </Button>
          }
        />
        <TooltipPopup side="top">Not helpful</TooltipPopup>
      </Tooltip>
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
        <img src={src} alt={name || role} className="size-full rounded-full object-cover" />
      ) : (
        <span>{name ? name[0]?.toUpperCase() : role === "user" ? "U" : "M"}</span>
      )}
    </div>
  );
}
