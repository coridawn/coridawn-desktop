"use client";

import type { ComponentProps, HTMLAttributes } from "react";
import { memo } from "react";
import type { UIMessage } from "ai";
import { Streamdown } from "streamdown";
import { Button } from "@indisoftpro/ui/components/ui/button";
import {
  Tooltip,
  TooltipPopup,
  TooltipProvider,
  TooltipTrigger,
} from "@indisoftpro/ui/components/ui/tooltip";
import { cn } from "@indisoftpro/ui/lib/utils";

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: UIMessage["role"];
};

export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    data-slot="ai-message"
    className={cn(
      "group flex w-full min-w-0 flex-col gap-2",
      from === "user"
        ? "is-user ml-auto max-w-chat-user items-end"
        : "is-assistant max-w-full items-start",
      className,
    )}
    {...props}
  />
);

export type MessageContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageContent = ({
  children,
  className,
  ...props
}: MessageContentProps) => (
  <div
    data-slot="ai-message-content"
    className={cn(
      "flex min-w-0 max-w-full flex-col gap-2 text-sm text-foreground",
      "group-[.is-user]:ml-auto group-[.is-user]:w-fit group-[.is-user]:rounded-card group-[.is-user]:bg-surface-secondary group-[.is-user]:px-3.5 group-[.is-user]:py-2.5",
      "group-[.is-assistant]:w-full",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

export type MessageActionsProps = ComponentProps<"div">;

export const MessageActions = ({
  className,
  children,
  ...props
}: MessageActionsProps) => (
  <div
    data-slot="ai-message-actions"
    className={cn(
      "flex items-center gap-1 pt-0.5 text-muted-foreground",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

export type MessageActionProps = ComponentProps<typeof Button> & {
  tooltip?: string;
  label?: string;
};

export const MessageAction = ({
  tooltip,
  children,
  label,
  variant = "tertiary",
  size = "icon",
  className,
  ...props
}: MessageActionProps) => {
  const button = (
    <Button
      size={size}
      type="button"
      variant={variant}
      aria-label={label || tooltip}
      className={cn(
        "rounded-full text-muted-foreground hover:text-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </Button>
  );

  if (tooltip) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger render={button} />
          <TooltipPopup>{tooltip}</TooltipPopup>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return button;
};

export type MessageResponseProps = ComponentProps<typeof Streamdown>;

export const MessageResponse = memo(
  ({ className, ...props }: MessageResponseProps) => (
    <Streamdown
      className={cn(
        "min-w-0 w-full text-sm leading-relaxed text-foreground break-words",
        "[&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        "[&_p]:leading-relaxed [&_p+p]:mt-2",
        "[&_h1]:mt-3 [&_h1]:text-sm [&_h1]:font-semibold [&_h2]:mt-2.5 [&_h2]:text-sm [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:text-sm [&_h3]:font-semibold",
        "[&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:ps-5 [&_ul]:space-y-1",
        "[&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:ps-5 [&_ol]:space-y-1",
        "[&_strong]:font-semibold [&_strong]:tabular-nums",
        "[&_code]:rounded-badge [&_code]:bg-surface-secondary [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs",
        "[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-card [&_pre]:border [&_pre]:border-border [&_pre]:bg-surface-secondary [&_pre]:p-3 [&_pre]:text-xs",
        "[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:overflow-hidden [&_table]:rounded-card [&_table]:border [&_table]:border-border [&_table]:text-xs",
        "[&_th]:border-b [&_th]:border-border [&_th]:bg-surface-secondary [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted-foreground",
        "[&_td]:border-b [&_td]:border-border/60 [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:tabular-nums",
        className,
      )}
      {...props}
    />
  ),
  (prevProps, nextProps) =>
    prevProps.children === nextProps.children &&
    prevProps.isAnimating === nextProps.isAnimating,
);

MessageResponse.displayName = "MessageResponse";

export type MessageToolbarProps = ComponentProps<"div">;

export const MessageToolbar = ({
  className,
  children,
  ...props
}: MessageToolbarProps) => (
  <div
    className={cn(
      "mt-2 flex w-full items-center justify-between gap-2",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);
