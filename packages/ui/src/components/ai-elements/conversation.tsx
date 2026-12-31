"use client";

import type { ComponentProps } from "react";
import { useCallback } from "react";
import type { UIMessage } from "ai";
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";
import { Button } from "@coridawn/ui/components/ui/button";
import { ArrowDownIcon, DownloadIcon } from "@coridawn/ui/components/ui/icons";
import {
  Illustration,
  type IllustrationName,
  type IllustrationSize,
} from "@coridawn/ui/components/ui/illustration";
import { cn } from "@coridawn/ui/lib/utils";

export type ConversationProps = ComponentProps<typeof StickToBottom>;

export const Conversation = ({ className, ...props }: ConversationProps) => (
  <StickToBottom
    className={cn("relative min-h-0 flex-1 overflow-y-hidden", className)}
    initial="smooth"
    resize="smooth"
    role="log"
    {...props}
  />
);

export type ConversationContentProps = ComponentProps<
  typeof StickToBottom.Content
>;

export const ConversationContent = ({
  className,
  ...props
}: ConversationContentProps) => (
  <StickToBottom.Content
    className={cn("flex flex-col gap-5 p-3 sm:p-4", className)}
    {...props}
  />
);

export type ConversationEmptyStateProps = ComponentProps<"div"> & {
  title?: string;
  description?: string;
  icon?: React.ReactNode;
  illustration?: IllustrationName;
  illustrationSize?: IllustrationSize;
};

export const ConversationEmptyState = ({
  className,
  title = "No messages yet",
  description = "Ask Scout about your books, GST, or app workflows.",
  icon,
  illustration = "ai-scout-welcome",
  illustrationSize = "lg",
  children,
  ...props
}: ConversationEmptyStateProps) => (
  <div
    className={cn(
      "flex size-full flex-col items-center justify-center gap-3 p-6 text-center",
      className,
    )}
    {...props}
  >
    {children ?? (
      <>
        <Illustration
          name={illustration}
          size={illustrationSize}
          fallback={
            icon ? <div className="text-muted-foreground">{icon}</div> : null
          }
        />
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {description && (
            <p className="text-xs text-muted-foreground">{description}</p>
          )}
        </div>
      </>
    )}
  </div>
);

export type ConversationScrollButtonProps = ComponentProps<typeof Button>;

export const ConversationScrollButton = ({
  className,
  ...props
}: ConversationScrollButtonProps) => {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();

  const handleScrollToBottom = useCallback(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  if (isAtBottom) return null;

  return (
    <Button
      className={cn(
        "absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-card shadow-popover",
        className,
      )}
      onClick={handleScrollToBottom}
      size="icon"
      type="button"
      variant="secondary"
      aria-label="Scroll to bottom"
      {...props}
    >
      <ArrowDownIcon className="size-3.5" aria-hidden="true" />
    </Button>
  );
};

const getMessageText = (message: UIMessage): string =>
  message.parts
    .filter(
      (part): part is { type: "text"; text: string } => part.type === "text",
    )
    .map((part) => part.text)
    .join("");

export type ConversationDownloadProps = Omit<
  ComponentProps<typeof Button>,
  "onClick"
> & {
  messages: UIMessage[];
  filename?: string;
  formatMessage?: (message: UIMessage, index: number) => string;
};

const defaultFormatMessage = (message: UIMessage): string => {
  const roleLabel =
    message.role.charAt(0).toUpperCase() + message.role.slice(1);
  return `**${roleLabel}:** ${getMessageText(message)}`;
};

export const ConversationDownload = ({
  messages,
  filename = "scout-conversation.md",
  formatMessage = defaultFormatMessage,
  className,
  children,
  ...props
}: ConversationDownloadProps) => {
  const handleDownload = useCallback(() => {
    const markdown = messages.map((m, i) => formatMessage(m, i)).join("\n\n");
    const blob = new Blob([markdown], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [messages, filename, formatMessage]);

  return (
    <Button
      className={cn(className)}
      onClick={handleDownload}
      size="icon"
      type="button"
      variant="tertiary"
      aria-label="Download conversation"
      {...props}
    >
      {children ?? <DownloadIcon className="size-3.5" aria-hidden="true" />}
    </Button>
  );
};
