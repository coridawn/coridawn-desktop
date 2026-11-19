"use client";

import * as React from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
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
import { Code } from "@indisoftpro/ui/components/ui/code";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@indisoftpro/ui/components/ui/table";
import { normalizeStreamingMarkdown } from "./markdown";

export interface MessageProps extends React.HTMLAttributes<HTMLDivElement> {
  align?: "start" | "end";
  from?: "user" | "assistant";
}

export function Message({
  align,
  from,
  children,
  className = "",
  ...props
}: MessageProps) {
  const resolvedRole = from ?? (align === "end" ? "user" : "assistant");
  const resolvedAlign = align ?? (resolvedRole === "user" ? "end" : "start");
  return (
    <div
      data-slot="message"
      data-role={resolvedRole}
      data-align={resolvedAlign}
      className={cn(
        "group/message flex w-full min-w-0 text-sm",
        resolvedRole === "user" && "justify-end",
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
                <CheckIcon
                  className="size-3.5 text-success"
                  aria-hidden="true"
                />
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

export interface MessageResponseProps {
  children: string;
  isStreaming?: boolean;
  className?: string;
}

/**
 * Assistant prose renderer (`shadcn/ui` AI Elements pattern) backed by `react-markdown` + `remark-gfm`.
 * Normalizes incremental SSE chunks cleanly and maps GFM tables/code to `@indisoftpro/ui` primitives.
 */
export function MessageResponse({
  children,
  isStreaming = false,
  className,
}: MessageResponseProps) {
  const normalized = React.useMemo(
    () => normalizeStreamingMarkdown(children),
    [children],
  );

  if (!normalized.trim()) return null;

  return (
    <div
      data-slot="message-response"
      data-streaming={isStreaming ? "true" : undefined}
      className={cn(
        "flex min-w-0 flex-col gap-2 text-sm leading-relaxed text-foreground break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0",
        className,
      )}
    >
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children: content }) => (
            <h3 className="mt-2 text-sm font-semibold tracking-tight text-foreground">
              {content}
            </h3>
          ),
          h2: ({ children: content }) => (
            <h3 className="mt-2 text-sm font-semibold tracking-tight text-foreground">
              {content}
            </h3>
          ),
          h3: ({ children: content }) => (
            <h4 className="mt-1.5 text-sm font-semibold tracking-tight text-foreground">
              {content}
            </h4>
          ),
          h4: ({ children: content }) => (
            <h5 className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {content}
            </h5>
          ),
          p: ({ children: content }) => (
            <p className="text-sm leading-relaxed text-foreground">{content}</p>
          ),
          ul: ({ children: content }) => (
            <ul className="flex list-disc flex-col gap-1 ps-5 text-sm leading-relaxed text-foreground">
              {content}
            </ul>
          ),
          ol: ({ children: content }) => (
            <ol className="flex list-decimal flex-col gap-1 ps-5 text-sm leading-relaxed text-foreground">
              {content}
            </ol>
          ),
          li: ({ children: content }) => <li className="ps-0.5">{content}</li>,
          strong: ({ children: content }) => (
            <strong className="font-semibold text-foreground tabular-nums">
              {content}
            </strong>
          ),
          hr: () => <hr className="my-1 border-border/60" />,
          blockquote: ({ children: content }) => (
            <blockquote className="border-s-2 border-border ps-3 text-xs text-muted-foreground">
              {content}
            </blockquote>
          ),
          a: ({ href, children: content }) => {
            const safeHref = typeof href === "string" ? href : "";
            const isExternal = /^https?:\/\//i.test(safeHref);
            return (
              <a
                href={safeHref || "#"}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
                className="font-medium text-primary underline decoration-border-strong underline-offset-2 transition-colors hover:text-primary/80"
              >
                {content}
              </a>
            );
          },
          pre: ({ children: content }) => (
            <pre className="overflow-x-auto rounded-lg border border-border bg-surface-secondary px-3 py-2 text-xs text-foreground">
              {content}
            </pre>
          ),
          code: ({ className: codeClassName, children: content }) => {
            const isBlock = Boolean(codeClassName?.includes("language-"));
            if (isBlock) {
              return (
                <Code className="bg-transparent px-0 py-0 text-xs">
                  {content}
                </Code>
              );
            }
            return <Code className="text-xs">{content}</Code>;
          },
          table: ({ children: content }) => (
            <div className="my-1 overflow-x-auto rounded-lg border border-border bg-card">
              <Table className="text-xs">{content}</Table>
            </div>
          ),
          thead: ({ children: content }) => (
            <TableHeader>{content}</TableHeader>
          ),
          tbody: ({ children: content }) => <TableBody>{content}</TableBody>,
          tr: ({ children: content }) => <TableRow>{content}</TableRow>,
          th: ({ children: content }) => (
            <TableHead className="h-8 px-2.5 text-xs font-medium text-muted-foreground">
              {content}
            </TableHead>
          ),
          td: ({ children: content }) => (
            <TableCell className="px-2.5 py-1.5 text-xs tabular-nums">
              {content}
            </TableCell>
          ),
        }}
      >
        {normalized}
      </Markdown>
    </div>
  );
}
