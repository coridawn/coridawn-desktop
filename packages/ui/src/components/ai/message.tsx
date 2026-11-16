"use client";

import * as React from "react";
import {
  CheckIcon,
  CopyIcon,
  RefreshCwIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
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
  variant = "muted",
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
        "group/bubble relative flex w-fit max-w-[85%] min-w-0 flex-col gap-1",
        align === "end" && "ms-auto",
        variant === "default"
          ? "[&>[data-slot=bubble-content]]:bg-primary [&>[data-slot=bubble-content]]:text-primary-foreground"
          : "[&>[data-slot=bubble-content]]:bg-[var(--fill-secondary)] [&>[data-slot=bubble-content]]:text-foreground",
        align === "end"
          ? "[&>[data-slot=bubble-content]]:rounded-[16px] [&>[data-slot=bubble-content]]:rounded-br-[4px]"
          : "[&>[data-slot=bubble-content]]:rounded-[16px] [&>[data-slot=bubble-content]]:rounded-bl-[4px]",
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
        "w-fit max-w-full min-w-0 overflow-hidden border border-transparent px-3.5 py-2 text-sm leading-relaxed break-words",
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

export interface AssistantMessageActionsProps {
  textToCopy: string;
  onRegenerate?: () => void;
  extraActions?: React.ReactNode;
  className?: string;
}

export function AssistantMessageActions({
  textToCopy,
  onRegenerate,
  extraActions,
  className,
}: AssistantMessageActionsProps) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      data-slot="message-actions"
      className={cn(
        "flex items-center gap-1 pt-0.5 text-muted-foreground",
        className,
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={handleCopy}
              aria-label={copied ? "Copied answer" : "Copy answer"}
              className="rounded-full text-muted-foreground hover:text-foreground"
            >
              {copied ? (
                <CheckIcon className="size-3.5 text-success" aria-hidden="true" />
              ) : (
                <CopyIcon className="size-3.5" aria-hidden="true" />
              )}
            </Button>
          }
        />
        <TooltipPopup>{copied ? "Copied" : "Copy answer"}</TooltipPopup>
      </Tooltip>

      {onRegenerate && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={onRegenerate}
                aria-label="Regenerate answer"
                className="rounded-full text-muted-foreground hover:text-foreground"
              >
                <RefreshCwIcon className="size-3.5" aria-hidden="true" />
              </Button>
            }
          />
          <TooltipPopup>Regenerate</TooltipPopup>
        </Tooltip>
      )}

      {extraActions}
    </div>
  );
}
