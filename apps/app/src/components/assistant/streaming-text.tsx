"use client";

import * as React from "react";
import type { Fact } from "@indisoftpro/ai";
import { MessageResponse } from "@indisoftpro/ui/components/ai";

export interface StreamingTextProps {
  text: string;
  facts?: Fact[];
  isStreaming?: boolean;
  thought?: string;
  thoughtElapsedSeconds?: number;
  className?: string;
}

/**
 * Renders assistant Markdown prose via `<MessageResponse>` (`react-markdown` + `remark-gfm`),
 * with an optional collapsible reasoning note when `thought` is present.
 */
export function StreamingText({
  text,
  isStreaming = false,
  className = "",
}: StreamingTextProps) {
  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className}`}>
      {text && (
        <MessageResponse isStreaming={isStreaming}>{text}</MessageResponse>
      )}
    </div>
  );
}
