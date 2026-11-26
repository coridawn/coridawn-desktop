"use client";

import * as React from "react";
import {
  normalizeStreamingMarkdown,
  sanitizeToolSlugLeakage,
} from "@indisoftpro/ai";
import { MessageResponse } from "@indisoftpro/ui/components/ai";
import { cn } from "@indisoftpro/ui/lib/utils";

export interface StreamingMarkdownProps {
  text: string;
  isStreaming?: boolean;
  className?: string;
}

/**
 * Prevents partial trailing markdown tokens (`**`, `` ` ``, incomplete `###` headers)
 * from flickering as raw syntax while tokens are still streaming in.
 */
export function stabilizeStreamingMarkdown(raw: string, isStreaming: boolean): string {
  const sanitized = sanitizeToolSlugLeakage(normalizeStreamingMarkdown(raw));
  if (!isStreaming) return sanitized;

  let out = sanitized;
  // Hold trailing bare heading hashes (`\n###` before text arrives)
  out = out.replace(/(?:^|\n)#{1,6}[ \t]*$/g, "");
  // Auto-balance an unclosed bold fence on the active last line during streaming
  const lastNewline = out.lastIndexOf("\n");
  const tail = lastNewline >= 0 ? out.slice(lastNewline + 1) : out;
  const boldMatches = tail.match(/\*\*/g);
  if (boldMatches && boldMatches.length % 2 === 1) {
    out = `${out}**`;
  }
  const codeMatches = tail.match(/`/g);
  if (codeMatches && codeMatches.length % 2 === 1 && !tail.includes("```")) {
    out = `${out}\``;
  }
  return out;
}

export function StreamingMarkdown({
  text,
  isStreaming = false,
  className,
}: StreamingMarkdownProps) {
  const displayText = React.useMemo(
    () => stabilizeStreamingMarkdown(text, isStreaming),
    [text, isStreaming],
  );

  if (!displayText.trim()) return null;

  return (
    <div
      data-slot="copilot-streaming-markdown"
      className={cn(
        "min-w-0",
        isStreaming && "indi-stream-reveal motion-reduce:animate-none",
        className,
      )}
    >
      <MessageResponse isStreaming={isStreaming}>{displayText}</MessageResponse>
    </div>
  );
}
